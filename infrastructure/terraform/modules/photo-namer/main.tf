# The photo namer: BioCLIP 2.5, an open model from Hugging Face that tells what
# plant or animal is in a photo. It runs on SageMaker Serverless Inference, so
# nothing runs, and nothing is paid, while nobody shows it a photo. Without
# this module the site works as before, and the camera button is not there.
#
# models/species has the code, the tests it passed, and the script that packs it.

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

# Hugging Face and AWS make this container together, and AWS hosts it.
data "aws_sagemaker_prebuilt_ecr_image" "hugging_face" {
  repository_name = "huggingface-pytorch-inference"
  image_tag       = var.container
}

locals {
  name    = "park-journal-${var.environment}-photo-namer"
  account = data.aws_caller_identity.current.account_id
  region  = data.aws_region.current.region
  # A new package gets a new name, and so a new model next to the old one until it is ready.
  version = substr(var.archive.sha256, 0, 12)
  # Built from its name, because the role is needed before there is an endpoint.
  endpoint = "arn:aws:sagemaker:${local.region}:${local.account}:endpoint/${local.name}"
}

resource "aws_s3_bucket" "model" {
  bucket = "${local.name}-${local.account}"

  # uv run python package.py makes the package again.
  force_destroy = true
}

resource "aws_s3_bucket_public_access_block" "model" {
  bucket                  = aws_s3_bucket.model.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "model" {
  bucket = aws_s3_bucket.model.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

# Over 1 GB, so only the first deploy and one with a new package take a while.
resource "aws_s3_object" "model" {
  bucket = aws_s3_bucket.model.id
  key    = "${local.version}/model.tar.gz"
  source = var.archive.file

  lifecycle {
    create_before_destroy = true
  }

  depends_on = [aws_s3_bucket_public_access_block.model, aws_s3_bucket_ownership_controls.model]
}

data "aws_iam_policy_document" "assume" {
  statement {
    effect  = "Allow"
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["sagemaker.amazonaws.com"]
    }

    condition {
      test     = "ArnLike"
      variable = "aws:SourceArn"
      values   = ["arn:aws:sagemaker:${local.region}:${local.account}:*"]
    }
  }
}

resource "aws_iam_role" "model" {
  name               = local.name
  description        = "What the photo model may do: load itself and write its log."
  assume_role_policy = data.aws_iam_policy_document.assume.json
}

data "aws_iam_policy_document" "model" {
  statement {
    sid       = "LoadItself"
    effect    = "Allow"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.model.arn}/*"]
  }

  statement {
    sid       = "FetchItsContainer"
    effect    = "Allow"
    actions   = ["ecr:BatchCheckLayerAvailability", "ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer"]
    resources = ["arn:aws:ecr:${local.region}:${data.aws_sagemaker_prebuilt_ecr_image.hugging_face.registry_id}:repository/huggingface-pytorch-inference"]
  }

  # AWS offers no narrower form of this one. By itself it opens nothing.
  statement {
    sid       = "SignInToTheContainerStore"
    effect    = "Allow"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }

  statement {
    sid       = "WriteItsLog"
    effect    = "Allow"
    actions   = ["logs:CreateLogStream", "logs:DescribeLogStreams", "logs:PutLogEvents"]
    resources = [aws_cloudwatch_log_group.model.arn, "${aws_cloudwatch_log_group.model.arn}:*"]
  }
}

resource "aws_iam_role_policy" "model" {
  name   = "photo-namer"
  role   = aws_iam_role.model.id
  policy = data.aws_iam_policy_document.model.json
}

# How long each answer took, and errors. Never a photo or what was in it.
resource "aws_cloudwatch_log_group" "model" {
  name              = "/aws/sagemaker/Endpoints/${local.name}"
  retention_in_days = 14
}

resource "aws_sagemaker_model" "model" {
  name               = "${local.name}-${local.version}"
  execution_role_arn = aws_iam_role.model.arn

  primary_container {
    image          = data.aws_sagemaker_prebuilt_ecr_image.hugging_face.registry_path
    model_data_url = "s3://${aws_s3_object.model.bucket}/${aws_s3_object.model.key}"

    environment = {
      # Each worker holds the whole model, and there is memory for one.
      SAGEMAKER_MODEL_SERVER_WORKERS = "1"
      # Everything it needs is in the package.
      HF_HUB_OFFLINE = "1"
    }
  }

  lifecycle {
    create_before_destroy = true
  }

  depends_on = [aws_iam_role_policy.model]
}

resource "aws_sagemaker_endpoint_configuration" "model" {
  name_prefix = "${local.name}-"

  production_variants {
    variant_name = "only"
    model_name   = aws_sagemaker_model.model.name

    serverless_config {
      # It needs just over 4 GB, and memory comes with processor speed.
      memory_size_in_mb = 6144
      # Also a limit on what a mistake can cost.
      max_concurrency = var.photos_at_once
    }
  }

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_sagemaker_endpoint" "model" {
  name                 = local.name
  endpoint_config_name = aws_sagemaker_endpoint_configuration.model.name

  depends_on = [aws_cloudwatch_log_group.model]
}

data "aws_iam_policy_document" "server" {
  statement {
    sid       = "ShowItAPhoto"
    effect    = "Allow"
    actions   = ["sagemaker:InvokeEndpoint"]
    resources = [local.endpoint]
  }
}

resource "aws_iam_role_policy" "server" {
  name   = "photo-namer"
  role   = var.server_role
  policy = data.aws_iam_policy_document.server.json
}
