output "address" {
  description = "Where the website is."
  value       = "https://${var.domain_name}"
}

output "delivery_address" {
  description = "Where the domain's CNAME record has to point."
  value       = aws_cloudfront_distribution.site.domain_name
}

output "pages_bucket" {
  description = "Where the pages are kept."
  value       = { name = aws_s3_bucket.pages.id, arn = aws_s3_bucket.pages.arn }
}

output "distribution" {
  description = "The CloudFront distribution that serves them."
  value       = { id = aws_cloudfront_distribution.site.id, arn = aws_cloudfront_distribution.site.arn }
}

output "server_function_arn" {
  description = "The sign-in and journal function."
  value       = aws_lambda_function.server.arn
}

output "server_role" {
  description = "Name of the role the sign-in and journal function runs as."
  value       = aws_iam_role.server.name
}
