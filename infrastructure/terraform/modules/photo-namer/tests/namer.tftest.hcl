# Runs with a pretend AWS: terraform test. Nothing is created.
mock_provider "aws" {
  mock_data "aws_caller_identity" {
    defaults = { account_id = "111122223333" }
  }
  mock_data "aws_region" {
    defaults = { region = "us-east-1" }
  }
  mock_data "aws_sagemaker_prebuilt_ecr_image" {
    defaults = {
      registry_id   = "444455556666"
      registry_path = "444455556666.dkr.ecr.us-east-1.amazonaws.com/huggingface-pytorch-inference:test"
    }
  }
  mock_data "aws_iam_policy_document" {
    defaults = { json = "{\"Version\":\"2012-10-17\",\"Statement\":[]}" }
  }
  mock_resource "aws_s3_bucket" {
    defaults = { arn = "arn:aws:s3:::model" }
  }
  mock_resource "aws_iam_role" {
    defaults = { arn = "arn:aws:iam::111122223333:role/model" }
  }
  mock_resource "aws_cloudwatch_log_group" {
    defaults = { arn = "arn:aws:logs:us-east-1:111122223333:log-group:model" }
  }
}

variables {
  environment = "test"
  archive     = { file = "main.tf", sha256 = "1fde741caab2703f1e4049ae96c3946f6ef4583137bf8e56f3a9ca06187bf8b8" }
  server_role = "server"
}

run "costs_nothing_while_idle" {
  assert {
    condition     = one(one(aws_sagemaker_endpoint_configuration.model.production_variants).serverless_config).provisioned_concurrency == null && one(aws_sagemaker_endpoint_configuration.model.production_variants).instance_type == null
    error_message = "No server may run while nobody asks."
  }
  assert {
    condition     = one(one(aws_sagemaker_endpoint_configuration.model.production_variants).serverless_config).max_concurrency <= 2
    error_message = "Few at once, so a mistake cannot cost much."
  }
}

run "the_model_reaches_nothing_else" {
  assert {
    condition = alltrue([
      for rule in data.aws_iam_policy_document.model.statement :
      rule.actions == toset(["ecr:GetAuthorizationToken"]) || !contains(rule.resources, "*")
    ])
    error_message = "Only the sign-in to the container store may name everything."
  }
  assert {
    condition     = toset(flatten([for rule in data.aws_iam_policy_document.model.statement : rule.actions if anytrue([for action in rule.actions : startswith(action, "s3:")])])) == toset(["s3:GetObject"])
    error_message = "The model may only read its package."
  }
  assert {
    condition     = one(one(data.aws_iam_policy_document.assume.statement).condition).values == tolist(["arn:aws:sagemaker:us-east-1:111122223333:*"])
    error_message = "Only this account's SageMaker may use the role."
  }
  assert {
    condition     = alltrue([aws_s3_bucket_public_access_block.model.block_public_acls, aws_s3_bucket_public_access_block.model.block_public_policy, aws_s3_bucket_public_access_block.model.ignore_public_acls, aws_s3_bucket_public_access_block.model.restrict_public_buckets])
    error_message = "The bucket is private."
  }
}

run "the_server_may_only_show_photos" {
  assert {
    condition     = one(data.aws_iam_policy_document.server.statement).actions == toset(["sagemaker:InvokeEndpoint"]) && one(data.aws_iam_policy_document.server.statement).resources == toset(["arn:aws:sagemaker:us-east-1:111122223333:endpoint/park-journal-test-photo-namer"])
    error_message = "The server may use one endpoint and nothing else of SageMaker."
  }
  assert {
    condition     = output.environment_variables.LOOK_ENDPOINT == "park-journal-test-photo-namer"
    error_message = "The server has to know which endpoint."
  }
}

run "a_new_package_makes_a_new_model" {
  variables {
    archive = { file = "main.tf", sha256 = "0000000000000000000000000000000000000000000000000000000000000000" }
  }
  assert {
    condition     = endswith(aws_sagemaker_model.model.name, "-000000000000") && startswith(aws_s3_object.model.key, "000000000000/")
    error_message = "The names come from the package."
  }
}

run "refuses_a_wrong_checksum" {
  command = plan
  variables {
    archive = { file = "main.tf", sha256 = "latest" }
  }
  expect_failures = [var.archive]
}
