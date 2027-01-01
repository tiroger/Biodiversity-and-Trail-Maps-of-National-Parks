# Runs with a pretend AWS: terraform test. Nothing is created.
mock_provider "tls" {}
mock_provider "aws" {
  mock_data "aws_iam_policy_document" {
    defaults = { json = "{\"Version\":\"2012-10-17\",\"Statement\":[]}" }
  }
  mock_resource "aws_s3_bucket" {
    defaults = { arn = "arn:aws:s3:::photos" }
  }
  mock_resource "aws_ssm_parameter" {
    defaults = { arn = "arn:aws:ssm:us-east-1:111122223333:parameter/park-journal/test/photo-pass-key" }
  }
}

variables {
  environment      = "test"
  distribution_arn = "arn:aws:cloudfront::111122223333:distribution/E1"
  server_role      = "server"
}

run "photos_are_private" {
  assert {
    condition = alltrue([
      aws_s3_bucket_public_access_block.photos.block_public_acls, aws_s3_bucket_public_access_block.photos.block_public_policy,
      aws_s3_bucket_public_access_block.photos.ignore_public_acls, aws_s3_bucket_public_access_block.photos.restrict_public_buckets,
    ])
    error_message = "The bucket must never be public."
  }
  assert {
    condition = alltrue([
      for rule in data.aws_iam_policy_document.photos.statement : rule.effect == "Deny" || (
        rule.actions == toset(["s3:GetObject"]) && one(rule.principals).identifiers == toset(["cloudfront.amazonaws.com"]) &&
        one(rule.condition).values == tolist(["arn:aws:cloudfront::111122223333:distribution/E1"])
      )
    ])
    error_message = "Only this website may read a photo."
  }
  assert {
    condition     = toset(flatten([for rule in data.aws_iam_policy_document.server.statement : rule.actions])) == toset(["ssm:GetParameter", "s3:DeleteObject"])
    error_message = "The server may only sign passes and delete photos."
  }
  assert {
    condition     = aws_ssm_parameter.pass.type == "SecureString"
    error_message = "The key must be kept encrypted."
  }
}
