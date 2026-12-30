# Runs with a pretend AWS: terraform test. Nothing is created.
mock_provider "aws" {
  mock_data "aws_iam_policy_document" {
    defaults = { json = "{\"Version\":\"2012-10-17\",\"Statement\":[]}" }
  }
  mock_resource "aws_sesv2_email_identity" {
    defaults = { arn = "arn:aws:ses:us-east-1:111122223333:identity/sender@park.test" }
  }
}

variables {
  environment  = "test"
  sender_email = "Sender@park.test"
  families     = { home = ["One@park.test", "two@park.test"] }
}

run "only_invited_adults" {
  command = plan

  assert {
    condition     = aws_cognito_user_pool.family.admin_create_user_config[0].allow_admin_create_user_only
    error_message = "Strangers must not be able to sign up."
  }
  assert {
    condition     = !contains(aws_cognito_user_pool_client.web.write_attributes, "custom:family")
    error_message = "An adult must not be able to move into another family."
  }
  assert {
    condition     = aws_cognito_user.adult["one@park.test"].attributes["family"] == "home" && length(aws_cognito_user.adult) == 2
    error_message = "Each adult belongs to the family they are listed under."
  }
  assert {
    condition     = toset(keys(aws_sesv2_email_identity.confirmed)) == toset(["sender@park.test", "one@park.test", "two@park.test"])
    error_message = "The sandbox only sends to confirmed addresses."
  }
}

run "journals_are_hard_to_lose" {
  command = plan

  assert {
    condition     = aws_dynamodb_table.family.deletion_protection_enabled && aws_dynamodb_table.family.point_in_time_recovery[0].enabled
    error_message = "The table must be protected and backed up."
  }
}

run "one_family_each" {
  command = plan
  variables {
    families = { home = ["one@park.test"], other = ["One@park.test"] }
  }
  expect_failures = [var.families]
}
