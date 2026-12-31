output "role_arn" {
  description = "Goes into the GitHub environment as the secret AWS_ROLE_ARN. It holds the account number."
  value       = aws_iam_role.github.arn
}
