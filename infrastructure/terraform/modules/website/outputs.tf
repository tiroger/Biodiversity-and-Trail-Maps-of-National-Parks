output "address" {
  description = "Where the website is."
  value       = "https://${aws_cloudfront_distribution.site.domain_name}"
}

output "pages_bucket" {
  description = "Where the pages are kept."
  value       = { name = aws_s3_bucket.pages.id, arn = aws_s3_bucket.pages.arn }
}

output "distribution" {
  description = "The CloudFront distribution that serves them."
  value       = { id = aws_cloudfront_distribution.site.id, arn = aws_cloudfront_distribution.site.arn }
}
