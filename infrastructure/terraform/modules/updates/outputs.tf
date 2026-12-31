output "work_bucket" {
  description = "Where npm run deploy puts the code."
  value       = aws_s3_bucket.work.id
}

output "work_bucket_arn" {
  description = "The same, for what may write to it."
  value       = aws_s3_bucket.work.arn
}

output "build_project_arn" {
  description = "The CodeBuild project that builds the pages."
  value       = aws_codebuild_project.site.arn
}

output "notices_function_arn" {
  description = "The hourly check."
  value       = aws_lambda_function.notices.arn
}

output "settings_path" {
  description = "Where npm run deploy puts the NPS key and the Mapbox token."
  value       = local.settings_path
}
