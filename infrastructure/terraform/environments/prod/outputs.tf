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

output "build_project" {
  value = module.updates.build_project
}

output "notices_function" {
  value = module.updates.notices_function
}

output "settings_path" {
  value = module.updates.settings_path
}
