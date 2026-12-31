output "environment_variables" {
  description = "Settings the website's server needs. None of them is a secret."
  value = {
    FAMILY_TABLE     = aws_dynamodb_table.family.name
    FAMILY_USER_POOL = aws_cognito_user_pool.family.id
    FAMILY_CLIENT    = aws_cognito_user_pool_client.web.id
  }
}

output "journal_policy_arn" {
  description = "Attach to the role the website's server runs as."
  value       = aws_iam_policy.journal.arn
}
