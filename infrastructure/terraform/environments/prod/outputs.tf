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

output "settings_path" {
  value = module.updates.settings_path
}

output "github_role" {
  value = module.publishing.role_arn
}
