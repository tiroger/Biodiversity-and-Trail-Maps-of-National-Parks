# Keeps the site up to date with nobody watching.
#
#   every hour    a Lambda function writes live/notices.json: closures and dangers
#   every night   CodeBuild downloads all the park facts and builds every page
#
# When either one fails, the last good version stays online and an email goes out.

data "aws_caller_identity" "current" {}

locals {
  name = "park-journal-${var.environment}"
}

# ----------------------------------------------------------------- keys --

# Terraform sends the values and never keeps them, so they are not in its state.
# overwrite lets it take over the ones npm run deploy used to make by itself.
resource "aws_ssm_parameter" "nps_key" {
  name             = "/park-journal/${var.environment}/nps-api-key"
  type             = "SecureString"
  value_wo         = var.nps_api_key
  value_wo_version = var.keys_version.nps_api_key
  overwrite        = true
}

resource "aws_ssm_parameter" "recreation_key" {
  name             = "/park-journal/${var.environment}/recreation-api-key"
  type             = "SecureString"
  value_wo         = var.recreation_api_key
  value_wo_version = var.keys_version.recreation_api_key
}

resource "aws_ssm_parameter" "mapbox_token" {
  name             = "/park-journal/${var.environment}/mapbox-token"
  type             = "String"
  value_wo         = var.mapbox_token
  value_wo_version = var.keys_version.mapbox_token
  overwrite        = true
}

# -------------------------------------------------------------- notices --

data "archive_file" "notices" {
  type        = "zip"
  source_file = var.notices_file
  output_path = "${path.root}/.terraform/notices.zip"
}

data "aws_iam_policy_document" "assume" {
  for_each = toset(["lambda", "codebuild", "events"])

  statement {
    effect  = "Allow"
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["${each.key}.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "notices" {
  name               = "${local.name}-notices"
  description        = "Checks park notices every hour."
  assume_role_policy = data.aws_iam_policy_document.assume["lambda"].json
}

data "aws_iam_policy_document" "notices" {
  statement {
    sid       = "ReadTheNpsKey"
    effect    = "Allow"
    actions   = ["ssm:GetParameter"]
    resources = [aws_ssm_parameter.nps_key.arn]
  }

  statement {
    sid       = "WriteOneFile"
    effect    = "Allow"
    actions   = ["s3:PutObject"]
    resources = ["${var.pages_bucket.arn}/live/notices.json"]
  }

  statement {
    sid       = "WriteItsLog"
    effect    = "Allow"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.notices.arn}:*"]
  }
}

resource "aws_iam_role_policy" "notices" {
  name   = "notices"
  role   = aws_iam_role.notices.id
  policy = data.aws_iam_policy_document.notices.json
}

resource "aws_cloudwatch_log_group" "notices" {
  name              = "/aws/lambda/${local.name}-notices"
  retention_in_days = 14
}

resource "aws_lambda_function" "notices" {
  function_name    = "${local.name}-notices"
  description      = "Checks park notices every hour."
  role             = aws_iam_role.notices.arn
  runtime          = "nodejs24.x"
  architectures    = ["arm64"]
  handler          = "notices.handler"
  filename         = data.archive_file.notices.output_path
  source_code_hash = data.archive_file.notices.output_base64sha256
  memory_size      = 256
  timeout          = 90

  environment {
    variables = {
      NPS_CODES    = join(",", sort(tolist(var.park_codes)))
      NPS_KEY_NAME = aws_ssm_parameter.nps_key.name
      PAGES_BUCKET = var.pages_bucket.name
    }
  }

  # Terraform only puts the first version there. release.ts replaces it.
  lifecycle {
    ignore_changes = [filename, source_code_hash]
  }

  depends_on = [aws_cloudwatch_log_group.notices, aws_iam_role_policy.notices]
}

resource "aws_cloudwatch_event_rule" "hourly" {
  name                = "${local.name}-hourly"
  description         = "Check park notices."
  schedule_expression = "rate(1 hour)"
}

resource "aws_cloudwatch_event_target" "hourly" {
  rule = aws_cloudwatch_event_rule.hourly.name
  arn  = aws_lambda_function.notices.arn
}

resource "aws_lambda_permission" "hourly" {
  statement_id  = "OnlyThisSchedule"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.notices.function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.hourly.arn
}

# -------------------------------------------------------- nightly build --

# The code to build, and the last good download of the park facts.
resource "aws_s3_bucket" "work" {
  bucket        = "${local.name}-work-${data.aws_caller_identity.current.account_id}"
  force_destroy = true
}

resource "aws_s3_bucket_public_access_block" "work" {
  bucket                  = aws_s3_bucket.work.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_iam_role" "build" {
  name               = "${local.name}-build"
  description        = "Builds the pages and puts them online."
  assume_role_policy = data.aws_iam_policy_document.assume["codebuild"].json
}

data "aws_iam_policy_document" "build" {
  statement {
    sid       = "ListBothBuckets"
    effect    = "Allow"
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.work.arn, var.pages_bucket.arn]
  }

  statement {
    sid       = "ReadTheCodeAndFacts"
    effect    = "Allow"
    actions   = ["s3:GetObject", "s3:GetObjectVersion"]
    resources = ["${aws_s3_bucket.work.arn}/*"]
  }

  statement {
    sid       = "KeepTheNewFacts"
    effect    = "Allow"
    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.work.arn}/data/*"]
  }

  statement {
    sid       = "PutPagesOnline"
    effect    = "Allow"
    actions   = ["s3:PutObject", "s3:DeleteObject"]
    resources = ["${var.pages_bucket.arn}/*"]
  }

  statement {
    sid       = "ShowTheNewPages"
    effect    = "Allow"
    actions   = ["cloudfront:CreateInvalidation"]
    resources = [var.distribution.arn]
  }

  statement {
    sid       = "ReadSettings"
    effect    = "Allow"
    actions   = ["ssm:GetParameters"]
    resources = [aws_ssm_parameter.nps_key.arn, aws_ssm_parameter.recreation_key.arn, aws_ssm_parameter.mapbox_token.arn]
  }

  statement {
    sid       = "WriteItsLog"
    effect    = "Allow"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.build.arn}:*"]
  }
}

resource "aws_iam_role_policy" "build" {
  name   = "build"
  role   = aws_iam_role.build.id
  policy = data.aws_iam_policy_document.build.json
}

resource "aws_cloudwatch_log_group" "build" {
  name              = "/aws/codebuild/${local.name}"
  retention_in_days = 14
}

resource "aws_codebuild_project" "site" {
  name                   = local.name
  description            = "Downloads park facts, builds every page and puts them online."
  service_role           = aws_iam_role.build.arn
  build_timeout          = 30
  concurrent_build_limit = 1

  source {
    type     = "S3"
    location = "${aws_s3_bucket.work.id}/code.zip"
    buildspec = yamlencode({
      version = "0.2"
      phases = {
        install = { "runtime-versions" = { nodejs = "24" }, commands = ["npm ci --ignore-scripts --no-audit --no-fund"] }
        build   = { commands = ["node apps/web/scripts/publish.ts"] }
      }
    })
  }

  artifacts {
    type = "NO_ARTIFACTS"
  }

  environment {
    type         = "ARM_CONTAINER"
    compute_type = "BUILD_GENERAL1_SMALL"
    image        = "aws/codebuild/amazonlinux-aarch64-standard:3.0"

    environment_variable {
      name  = "PAGES_BUCKET"
      value = var.pages_bucket.name
    }

    environment_variable {
      name  = "WORK_BUCKET"
      value = aws_s3_bucket.work.id
    }

    environment_variable {
      name  = "DISTRIBUTION_ID"
      value = var.distribution.id
    }

    environment_variable {
      name  = "NPS_API_KEY"
      type  = "PARAMETER_STORE"
      value = aws_ssm_parameter.nps_key.name
    }

    environment_variable {
      name  = "RECREATIONS_GOVERNMENT_API_KEY"
      type  = "PARAMETER_STORE"
      value = aws_ssm_parameter.recreation_key.name
    }

    environment_variable {
      name  = "MAPBOX_TOKEN_LIVE"
      type  = "PARAMETER_STORE"
      value = aws_ssm_parameter.mapbox_token.name
    }
  }

  logs_config {
    cloudwatch_logs {
      group_name = aws_cloudwatch_log_group.build.name
    }
  }
}

resource "aws_cloudwatch_event_rule" "nightly" {
  name        = "${local.name}-nightly"
  description = "Build the site with new park facts."
  # Early morning in the United States, all year.
  schedule_expression = "cron(15 9 * * ? *)"
}

resource "aws_iam_role" "nightly" {
  name               = "${local.name}-nightly"
  description        = "Starts the nightly build."
  assume_role_policy = data.aws_iam_policy_document.assume["events"].json
}

data "aws_iam_policy_document" "nightly" {
  statement {
    effect    = "Allow"
    actions   = ["codebuild:StartBuild"]
    resources = [aws_codebuild_project.site.arn]
  }
}

resource "aws_iam_role_policy" "nightly" {
  name   = "start-build"
  role   = aws_iam_role.nightly.id
  policy = data.aws_iam_policy_document.nightly.json
}

resource "aws_cloudwatch_event_target" "nightly" {
  rule     = aws_cloudwatch_event_rule.nightly.name
  arn      = aws_codebuild_project.site.arn
  role_arn = aws_iam_role.nightly.arn
}

# ------------------------------------------------------ when it fails --

resource "aws_sns_topic" "problems" {
  name = "${local.name}-problems"
}

resource "aws_sns_topic_subscription" "email" {
  topic_arn = aws_sns_topic.problems.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

data "aws_iam_policy_document" "problems" {
  statement {
    effect    = "Allow"
    actions   = ["SNS:Publish"]
    resources = [aws_sns_topic.problems.arn]

    principals {
      type        = "Service"
      identifiers = ["events.amazonaws.com", "cloudwatch.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }
  }
}

resource "aws_sns_topic_policy" "problems" {
  arn    = aws_sns_topic.problems.arn
  policy = data.aws_iam_policy_document.problems.json
}

resource "aws_cloudwatch_event_rule" "build_failed" {
  name        = "${local.name}-build-failed"
  description = "The nightly build did not finish."

  event_pattern = jsonencode({
    source        = ["aws.codebuild"]
    "detail-type" = ["CodeBuild Build State Change"]
    detail = {
      "build-status" = ["FAILED", "FAULT", "TIMED_OUT", "STOPPED"]
      "project-name" = [local.name]
    }
  })
}

resource "aws_cloudwatch_event_target" "build_failed" {
  rule = aws_cloudwatch_event_rule.build_failed.name
  arn  = aws_sns_topic.problems.arn

  input_transformer {
    input_paths    = { status = "$.detail.build-status", log = "$.detail.additional-information.logs.deep-link" }
    input_template = "\"Park Journal could not be fully updated (<status>). People still see the last good version. Details: <log>\""
  }
}

# One missed hour is common and mends itself. Six hours without a
# single good check is worth an email, whether it failed or never ran.
resource "aws_cloudwatch_metric_alarm" "notices" {
  alarm_name          = "${local.name}-notices"
  alarm_description   = "Park notices have not been checked for 6 hours. Pages show when they last were."
  namespace           = "ParkJournal"
  metric_name         = aws_cloudwatch_log_metric_filter.checked.metric_transformation[0].name
  statistic           = "Sum"
  period              = 3600
  evaluation_periods  = 6
  comparison_operator = "LessThanThreshold"
  threshold           = 1
  treat_missing_data  = "breaching"
  alarm_actions       = [aws_sns_topic.problems.arn]
}

resource "aws_cloudwatch_log_metric_filter" "checked" {
  name           = "${local.name}-notices-checked"
  log_group_name = aws_cloudwatch_log_group.notices.name
  pattern        = "\"notices checked\""

  metric_transformation {
    namespace = "ParkJournal"
    name      = "${local.name}-notices-checked"
    value     = "1"
  }
}
