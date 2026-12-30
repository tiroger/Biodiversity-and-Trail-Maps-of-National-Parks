output "website_settings" {
  description = "Settings for the website's server."
  value       = module.family_accounts.environment_variables
}

output "journal_policy_arn" {
  description = "Attach to the role the website's server runs as."
  value       = module.family_accounts.journal_policy_arn
}
