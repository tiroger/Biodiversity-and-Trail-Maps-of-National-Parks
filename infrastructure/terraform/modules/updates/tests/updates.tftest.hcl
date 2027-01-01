# Runs with a pretend AWS: terraform test. Nothing is created.
mock_provider "archive" {}
mock_provider "aws" {
  mock_data "aws_iam_policy_document" {
    defaults = { json = "{\"Version\":\"2012-10-17\",\"Statement\":[]}" }
  }
  mock_resource "aws_iam_role" {
    defaults = { arn = "arn:aws:iam::111122223333:role/role" }
  }
  mock_resource "aws_lambda_function" {
    defaults = { arn = "arn:aws:lambda:us-east-1:111122223333:function:notices" }
  }
  mock_resource "aws_codebuild_project" {
    defaults = { arn = "arn:aws:codebuild:us-east-1:111122223333:project/site" }
  }
  mock_resource "aws_ssm_parameter" {
    defaults = { arn = "arn:aws:ssm:us-east-1:111122223333:parameter/park-journal/test/key" }
  }
  mock_resource "aws_sns_topic" {
    defaults = { arn = "arn:aws:sns:us-east-1:111122223333:problems" }
  }
  mock_resource "aws_cloudwatch_event_rule" {
    defaults = { arn = "arn:aws:events:us-east-1:111122223333:rule/rule" }
  }
}

variables {
  environment        = "test"
  notices_file       = "notices.js"
  park_codes         = ["zion", "acad", "seki"]
  alert_email        = "adult@park.test"
  pages_bucket       = { name = "pages", arn = "arn:aws:s3:::pages" }
  distribution       = { id = "E1", arn = "arn:aws:cloudfront::111122223333:distribution/E1" }
  nps_api_key        = "secret-key"
  recreation_api_key = "other-secret-key"
  mapbox_token       = "map-token"
  keys_version       = { nps_api_key = 1, recreation_api_key = 1, mapbox_token = 1 }
}

run "updates" {
  assert {
    condition     = aws_lambda_function.notices.environment[0].variables["NPS_CODES"] == "acad,seki,zion"
    error_message = "The hourly check must ask about every park."
  }
  assert {
    condition     = alltrue([for setting in aws_codebuild_project.site.environment[0].environment_variable : setting.type == "PARAMETER_STORE" if contains(["NPS_API_KEY", "RECREATIONS_GOVERNMENT_API_KEY", "MAPBOX_TOKEN_LIVE"], setting.name)])
    error_message = "Keys must be read when the build runs, and never be in Terraform's state."
  }
  assert {
    condition     = aws_ssm_parameter.nps_key.value_wo_version == 1 && aws_ssm_parameter.nps_key.type == "SecureString" && aws_ssm_parameter.recreation_key.value_wo_version == 1 && aws_ssm_parameter.recreation_key.type == "SecureString"
    error_message = "Terraform must send the key to AWS and keep no copy."
  }
  assert {
    condition     = alltrue([for rule in data.aws_iam_policy_document.build.statement : !strcontains(join(" ", rule.resources), "/*") || !contains(rule.actions, "ssm:GetParameters")])
    error_message = "The nightly build may read its own three keys, and not the one for the family's photos."
  }
  assert {
    condition     = aws_cloudwatch_metric_alarm.notices.treat_missing_data == "breaching"
    error_message = "A check that stops running must raise the alarm too."
  }
}
