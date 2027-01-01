# The camp helper: lets the website's server ask Claude where to camp. Claude
# runs in Amazon Bedrock, and is paid for by the question. Without this module
# the site works as before, and the question field is not there.

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

data "aws_iam_policy_document" "server" {
  # One model and nothing else, so that a mistake cannot call an expensive one.
  # The model has to be accepted once for the account, by a person: see the README.
  statement {
    sid       = "AskOneModel"
    effect    = "Allow"
    actions   = ["bedrock-mantle:CreateInference"]
    resources = ["arn:aws:bedrock-mantle:${data.aws_region.current.region}:${data.aws_caller_identity.current.account_id}:project/*"]

    condition {
      test     = "StringEquals"
      variable = "bedrock-mantle:Model"
      values   = [var.model]
    }
  }

  # The nightly build puts it there. It holds public facts only.
  statement {
    sid       = "ReadTheCampFacts"
    effect    = "Allow"
    actions   = ["s3:GetObject"]
    resources = ["${var.work_bucket.arn}/data/camp-facts.sqlite"]
  }
}

resource "aws_iam_role_policy" "server" {
  name   = "camp-helper"
  role   = var.server_role
  policy = data.aws_iam_policy_document.server.json
}
