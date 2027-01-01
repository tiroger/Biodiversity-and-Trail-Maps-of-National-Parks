# Used by npm run deploy.

output "address" {
  value = module.website.address
}

output "delivery_address" {
  value = module.website.delivery_address
}

output "work_bucket" {
  value = module.updates.work_bucket
}

output "github_role" {
  value = module.publishing.role_arn
}

# Used by npm run photos:send.

output "photos_bucket" {
  value = module.family_photos.bucket
}

output "family_table" {
  value = module.family_accounts.environment_variables.FAMILY_TABLE
}

output "families" {
  value = keys(var.families)
}
