# Runs with a pretend AWS: terraform test. Nothing is created.
mock_provider "aws" {
  mock_data "aws_caller_identity" {
    defaults = { account_id = "111122223333" }
  }
  mock_data "aws_region" {
    defaults = { region = "us-east-1" }
  }
  mock_data "aws_bedrock_inference_profile" {
    defaults = { models = [{ model_arn = "arn:aws:bedrock:us-east-1::foundation-model/anthropic.claude-sonnet-5-6" }] }
  }
  mock_data "aws_iam_policy_document" {
    defaults = { json = "{\"Version\":\"2012-10-17\",\"Statement\":[]}" }
  }
}

variables {
  work_bucket = { name = "work", arn = "arn:aws:s3:::work" }
  server_role = "server"
}

run "one_model_and_one_file" {
  assert {
    condition     = toset(flatten([for rule in data.aws_iam_policy_document.server.statement : rule.actions])) == toset(["bedrock:InvokeModel", "s3:GetObject"])
    error_message = "The server may only ask Claude and read one file."
  }
  assert {
    condition = alltrue([
      for rule in data.aws_iam_policy_document.server.statement :
      rule.resources == toset(["arn:aws:bedrock:us-east-1:111122223333:inference-profile/us.anthropic.claude-sonnet-5-6"]) ||
      (rule.resources == toset(["arn:aws:bedrock:us-east-1::foundation-model/anthropic.claude-sonnet-5-6"]) && one(rule.condition).variable == "bedrock:InferenceProfileArn")
      if contains(rule.actions, "bedrock:InvokeModel")
    ])
    error_message = "Only the one model may be asked."
  }
  assert {
    condition     = one([for rule in data.aws_iam_policy_document.server.statement : rule.resources if contains(rule.actions, "s3:GetObject")]) == toset(["arn:aws:s3:::work/data/helper-facts.sqlite"])
    error_message = "The server may read no other file of the nightly build."
  }
}
