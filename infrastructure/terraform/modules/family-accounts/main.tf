# The family's private side: who can sign in, and the journal.
#
# Adults are added here, never by signing up. Children have profiles in the
# journal and no account, so no child's email or password exists anywhere.

locals {
  name = "park-journal-${var.environment}"

  adults = merge([
    for family, emails in var.families : { for email in emails : lower(email) => family }
  ]...)

  confirmed = toset(concat([lower(var.sender_email)], var.confirm_adult_addresses ? keys(local.adults) : []))
}

# ----------------------------------------------------------------- email --

# Cognito's own sender cannot send sign-in codes, so they go through SES.
resource "aws_sesv2_email_identity" "confirmed" {
  for_each = local.confirmed

  email_identity = each.value
}

# -------------------------------------------------------------- sign-in --

resource "aws_cognito_user_pool" "family" {
  name = local.name

  # Email codes need Essentials, which is free for the first 10,000 people a month.
  user_pool_tier      = "ESSENTIALS"
  deletion_protection = "ACTIVE"

  username_attributes = ["email"]

  username_configuration {
    case_sensitive = false
  }

  admin_create_user_config {
    allow_admin_create_user_only = true
  }

  # The website only ever asks for an email code. PASSWORD is listed because
  # AWS's CDK documents it as required. Nobody has a password, and nobody can
  # set one, because recovery is limited to an administrator.
  sign_in_policy {
    allowed_first_auth_factors = ["PASSWORD", "EMAIL_OTP"]
  }

  account_recovery_setting {
    recovery_mechanism {
      name     = "admin_only"
      priority = 1
    }
  }

  email_configuration {
    email_sending_account = "DEVELOPER"
    source_arn            = aws_sesv2_email_identity.confirmed[lower(var.sender_email)].arn
    from_email_address    = "Park Journal <${var.sender_email}>"
  }

  # Which family's records an adult may open. Set when the adult is added, and
  # fixed from then on.
  schema {
    name                = "family"
    attribute_data_type = "String"
    mutable             = false

    string_attribute_constraints {
      min_length = 1
      max_length = 40
    }
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_cognito_user_pool_client" "web" {
  name         = "${local.name}-web"
  user_pool_id = aws_cognito_user_pool.family.id

  # Only the website's server calls Cognito, so browsers never see this ID.
  explicit_auth_flows           = ["ALLOW_USER_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"]
  prevent_user_existence_errors = "ENABLED"
  enable_token_revocation       = true

  # Minutes to find and type the code.
  auth_session_validity = 10

  # A device stays signed in for a year. A lost one is out within 15 minutes
  # of "Sign out everywhere".
  refresh_token_validity = 365
  id_token_validity      = 15
  access_token_validity  = 15

  token_validity_units {
    refresh_token = "days"
    id_token      = "minutes"
    access_token  = "minutes"
  }

  read_attributes  = ["email", "email_verified", "custom:family"]
  write_attributes = ["email"]
}

resource "aws_cognito_user" "adult" {
  for_each = local.adults

  user_pool_id   = aws_cognito_user_pool.family.id
  username       = each.key
  message_action = "SUPPRESS"

  attributes = {
    email          = each.key
    email_verified = "true"
    family         = each.value
  }
}

# -------------------------------------------------------------- journal --

# One partition per family. packages/core/src/family/records.ts defines what is
# in it.
resource "aws_dynamodb_table" "family" {
  name         = local.name
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "pk"
  range_key    = "sk"

  attribute {
    name = "pk"
    type = "S"
  }

  attribute {
    name = "sk"
    type = "S"
  }

  # Any second of the last 35 days can be restored.
  point_in_time_recovery {
    enabled = true
  }

  deletion_protection_enabled = true

  lifecycle {
    prevent_destroy = true
  }
}

# What the website's server may do: read and write journals, and count the
# questions to the camp helper. It cannot scan the table, and it needs no rights
# in Cognito, whose sign-in calls are open.
data "aws_iam_policy_document" "journal" {
  statement {
    sid       = "ReadAndWriteJournals"
    effect    = "Allow"
    actions   = ["dynamodb:Query", "dynamodb:BatchWriteItem", "dynamodb:UpdateItem"]
    resources = [aws_dynamodb_table.family.arn]
  }
}

resource "aws_iam_policy" "journal" {
  name        = "${local.name}-family-records"
  description = "Read and write family journals."
  policy      = data.aws_iam_policy_document.journal.json
}
