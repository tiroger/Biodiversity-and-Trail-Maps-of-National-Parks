output "work_bucket" {
  description = "Where npm run deploy puts the code."
  value       = aws_s3_bucket.work.id
}

output "build_project" {
  description = "The CodeBuild project that builds the pages."
  value       = aws_codebuild_project.site.name
}

output "notices_function" {
  description = "The hourly check."
  value       = aws_lambda_function.notices.function_name
}

output "settings_path" {
  description = "Where npm run deploy puts the NPS key and the Mapbox token."
  value       = local.settings_path
}
