# Lets GitHub publish the site after a merge, without a key that could leak.
#
# GitHub signs a note that says which workflow is running, and AWS swaps it for
# a short visit to the role below. Everyone on GitHub can get such a note, so
# the conditions are what keeps strangers out. All of them must match.

# Made for this account by another project, and shared. Never change it here.
data "aws_iam_openid_connect_provider" "github" {
  url = "https://token.actions.githubusercontent.com"
}

locals {
  name   = "park-journal-${var.environment}"
  github = "token.actions.githubusercontent.com"
}

data "aws_iam_policy_document" "assume" {
  statement {
    effect  = "Allow"
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [data.aws_iam_openid_connect_provider.github.arn]
    }

    condition {
      test     = "StringEquals"
      variable = "${local.github}:aud"
      values   = ["sts.amazonaws.com"]
    }

    # GitHub only lets the branch run in this environment.
    condition {
      test     = "StringEquals"
      variable = "${local.github}:sub"
      values   = ["repo:${var.repository}:environment:${var.github_environment}"]
    }

    # A name can be given up and taken by someone else. This number cannot.
    condition {
      test     = "StringEquals"
      variable = "${local.github}:repository_id"
      values   = [var.repository_id]
    }

    condition {
      test     = "StringEquals"
      variable = "${local.github}:ref"
      values   = ["refs/heads/${var.branch}"]
    }

    condition {
      test     = "StringEquals"
      variable = "${local.github}:job_workflow_ref"
      values   = ["${var.repository}/.github/workflows/publish.yml@refs/heads/${var.branch}"]
    }
  }
}

resource "aws_iam_role" "github" {
  name                 = "${local.name}-github"
  description          = "GitHub publishes the site with this after a merge."
  assume_role_policy   = data.aws_iam_policy_document.assume.json
  max_session_duration = 3600
}

# What apps/web/scripts/release.ts does. The role cannot open the journal, the
# keys or Terraform's state, and cannot give itself more. The code it publishes
# does run as the site, though. Whoever can merge to master is trusted with that.
data "aws_iam_policy_document" "publish" {
  statement {
    sid       = "HandOverTheCode"
    effect    = "Allow"
    actions   = ["s3:PutObject"]
    resources = ["${var.work_bucket_arn}/code.zip"]
  }

  statement {
    sid       = "BuildThePages"
    effect    = "Allow"
    actions   = ["codebuild:StartBuild", "codebuild:BatchGetBuilds"]
    resources = [var.build_project_arn]
  }

  statement {
    sid       = "UpdateTheFunctions"
    effect    = "Allow"
    actions   = ["lambda:UpdateFunctionCode", "lambda:GetFunctionConfiguration"]
    resources = [var.server_function_arn, var.notices_function_arn]
  }

  statement {
    sid       = "CheckTheNotices"
    effect    = "Allow"
    actions   = ["lambda:InvokeFunction"]
    resources = [var.notices_function_arn]
  }
}

resource "aws_iam_role_policy" "publish" {
  name   = "publish"
  role   = aws_iam_role.github.id
  policy = data.aws_iam_policy_document.publish.json
}
