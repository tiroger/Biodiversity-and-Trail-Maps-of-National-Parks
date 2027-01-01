# Runs with a pretend AWS: terraform test. Nothing is created.
mock_provider "archive" {}
mock_provider "aws" {
  mock_data "aws_iam_policy_document" {
    defaults = { json = "{\"Version\":\"2012-10-17\",\"Statement\":[]}" }
  }
  mock_resource "aws_iam_role" {
    defaults = { arn = "arn:aws:iam::111122223333:role/server" }
  }
  mock_resource "aws_lambda_function" {
    defaults = {
      arn        = "arn:aws:lambda:us-east-1:111122223333:function:server"
      invoke_arn = "arn:aws:apigateway:us-east-1:lambda:path/2015-03-31/functions/arn:aws:lambda:us-east-1:111122223333:function:server/invocations"
    }
  }
  mock_resource "aws_apigatewayv2_api" {
    defaults = {
      api_endpoint  = "https://abc.execute-api.us-east-1.amazonaws.com"
      execution_arn = "arn:aws:execute-api:us-east-1:111122223333:abc"
    }
  }
  mock_resource "aws_cloudfront_function" {
    defaults = { arn = "arn:aws:cloudfront::111122223333:function/page-address" }
  }
  mock_resource "aws_cloudfront_distribution" {
    defaults = { arn = "arn:aws:cloudfront::111122223333:distribution/E1", domain_name = "example.cloudfront.net" }
  }
}

variables {
  environment        = "test"
  domain_name        = "parks.test"
  certificate_arn    = "arn:aws:acm:us-east-1:111122223333:certificate/parks"
  server_file        = "index.js"
  server_settings    = { FAMILY_TABLE = "family" }
  journal_policy_arn = "arn:aws:iam::111122223333:policy/journal"
  photos             = { bucket_domain = "photos.s3.us-east-1.amazonaws.com", key_group = "group" }
}

run "website" {
  assert {
    condition     = aws_s3_bucket_public_access_block.pages.restrict_public_buckets && aws_s3_bucket_public_access_block.pages.block_public_policy
    error_message = "Only CloudFront may read the pages."
  }
  assert {
    condition     = data.aws_cloudfront_cache_policy.never.name == "Managed-CachingDisabled" && aws_cloudfront_distribution.site.ordered_cache_behavior[0].path_pattern == "/api/*"
    error_message = "A family's answers must never be cached."
  }
  assert {
    condition = one([
      for rule in aws_cloudfront_distribution.site.ordered_cache_behavior : rule.trusted_key_groups == tolist(["group"]) && rule.target_origin_id == "photos" if rule.path_pattern == "/photos/*"
    ])
    error_message = "A family's photo needs a signed pass."
  }
  assert {
    condition = alltrue([
      for rule in concat(aws_cloudfront_distribution.site.default_cache_behavior, aws_cloudfront_distribution.site.ordered_cache_behavior) : rule.target_origin_id != "photos" || length(rule.trusted_key_groups) == 1
    ])
    error_message = "There must be no way to the photos without a pass."
  }
  assert {
    condition     = [for origin in aws_cloudfront_distribution.site.origin : origin.domain_name if origin.origin_id == "server"] == ["abc.execute-api.us-east-1.amazonaws.com"]
    error_message = "The server's address must have no https:// in front."
  }
  assert {
    condition     = output.address == "https://parks.test" && output.delivery_address == "example.cloudfront.net"
    error_message = "The address must be the one people open."
  }
  assert {
    condition     = aws_cloudfront_distribution.site.aliases == toset(["parks.test"]) && aws_cloudfront_distribution.site.viewer_certificate[0].minimum_protocol_version == "TLSv1.2_2021"
    error_message = "CloudFront must answer to that address, with the certificate made for it."
  }
}
