output "bucket" {
  description = "Where the copies are kept."
  value       = aws_s3_bucket.photos.id
}

output "delivery" {
  description = "What the website needs to show them."
  value = {
    bucket_domain = aws_s3_bucket.photos.bucket_regional_domain_name
    key_group     = aws_cloudfront_key_group.pass.id
  }
}

output "environment_variables" {
  description = "Settings the website's server needs. None of them is a secret."
  value = {
    PHOTOS_BUCKET   = aws_s3_bucket.photos.id
    PHOTOS_KEY_ID   = aws_cloudfront_public_key.pass.id
    PHOTOS_KEY_NAME = aws_ssm_parameter.pass.name
  }
}
