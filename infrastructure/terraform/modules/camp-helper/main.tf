# The park helper: lets the website's server ask Claude about the parks. Claude
# runs in Amazon Bedrock, and is paid for by the question. Without this module
# the site works as before, and the Ask button is not there. The module keeps
# its first name, from when it only knew campgrounds.

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

# Amazon sends each question to one of its regions in the United States.
data "aws_bedrock_inference_profile" "model" {
  inference_profile_id = var.model
}

locals {
  profile = "arn:aws:bedrock:${data.aws_region.current.region}:${data.aws_caller_identity.current.account_id}:inference-profile/${var.model}"
}

data "aws_iam_policy_document" "server" {
  # One model and nothing else, so that a mistake cannot call an expensive one.
  # The model has to be accepted once for the account, by a person: see the README.
  statement {
    sid       = "AskOneModel"
    effect    = "Allow"
    actions   = ["bedrock:InvokeModel"]
    resources = [local.profile]
  }

  # The model itself, in each of those regions, and only by way of the above.
  statement {
    sid       = "AskItInItsRegions"
    effect    = "Allow"
    actions   = ["bedrock:InvokeModel"]
    resources = data.aws_bedrock_inference_profile.model.models[*].model_arn

    condition {
      test     = "StringEquals"
      variable = "bedrock:InferenceProfileArn"
      values   = [local.profile]
    }
  }

  # The nightly build puts it there. It holds public facts only.
  statement {
    sid       = "ReadTheParkFacts"
    effect    = "Allow"
    actions   = ["s3:GetObject"]
    resources = ["${var.work_bucket.arn}/data/helper-facts.sqlite"]
  }
}

resource "aws_iam_role_policy" "server" {
  name   = "camp-helper"
  role   = var.server_role
  policy = data.aws_iam_policy_document.server.json
}
