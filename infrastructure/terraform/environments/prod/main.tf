module "family_accounts" {
  source = "../../modules/family-accounts"

  environment  = "prod"
  sender_email = var.sender_email
  families     = var.families
}

# Made by the bootstrap folder. Nothing is found until the certificate has been issued.
data "aws_acm_certificate" "site" {
  domain      = var.domain_name
  statuses    = ["ISSUED"]
  most_recent = true
}

module "website" {
  source = "../../modules/website"

  environment        = "prod"
  domain_name        = var.domain_name
  certificate_arn    = data.aws_acm_certificate.site.arn
  server_file        = "${path.root}/../../../../apps/web/.aws/functions/server.js"
  journal_policy_arn = module.family_accounts.journal_policy_arn
  photos             = module.family_photos.delivery

  server_settings = merge(module.family_accounts.environment_variables, module.family_photos.environment_variables, module.camp_helper.environment_variables, module.photo_namer.environment_variables, {
    SITE_ADDRESS = "https://${var.domain_name}"
  })
}

module "family_photos" {
  source = "../../modules/family-photos"

  environment      = "prod"
  distribution_arn = module.website.distribution.arn
  server_role      = module.website.server_role
}

module "camp_helper" {
  source = "../../modules/camp-helper"

  work_bucket = { name = module.updates.work_bucket, arn = module.updates.work_bucket_arn }
  server_role = module.website.server_role
}

module "photo_namer" {
  source = "../../modules/photo-namer"

  environment = "prod"
  server_role = module.website.server_role

  archive = {
    file   = "${path.root}/../../../../models/species/.work/model.tar.gz"
    sha256 = jsondecode(file("${path.root}/../../../../models/species/package.json")).archive_sha256
  }
}

module "updates" {
  source = "../../modules/updates"

  environment  = "prod"
  notices_file = "${path.root}/../../../../apps/web/.aws/functions/notices.js"
  park_codes   = toset([for park in csvdecode(file("${path.root}/../../../../data/source/parks.csv")) : park.nps_api_code])
  alert_email  = var.sender_email
  pages_bucket = module.website.pages_bucket
  distribution = module.website.distribution

  nps_api_key        = var.nps_api_key
  recreation_api_key = var.recreation_api_key
  mapbox_token       = var.mapbox_token
  keys_version       = var.keys_version
}

module "publishing" {
  source = "../../modules/publishing"

  environment          = "prod"
  repository           = "tiroger/Biodiversity-and-Trail-Maps-of-National-Parks"
  repository_id        = "204775616"
  work_bucket_arn      = module.updates.work_bucket_arn
  build_project_arn    = module.updates.build_project_arn
  server_function_arn  = module.website.server_function_arn
  notices_function_arn = module.updates.notices_function_arn
}

# Emails when this project's spending passes half the limit, or is heading past
# it. It counts only what carries the Application tag, which has to be switched
# on once for the account in Billing, under Cost allocation tags.
resource "aws_budgets_budget" "monthly" {
  name         = "park-journal-monthly"
  budget_type  = "COST"
  limit_amount = tostring(var.monthly_budget_usd)
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  cost_filter {
    name   = "TagKeyValue"
    values = ["user:Application$park-journal"]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 50
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.sender_email]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = [var.sender_email]
  }
}
