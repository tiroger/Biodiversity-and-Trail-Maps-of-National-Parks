# The family's photos: a private bucket, and the key that opens it for a
# signed-in family.
#
# The website's server signs a pass for one family's folder. The browser sends
# it with every picture, and CloudFront checks it before it asks the bucket.

data "aws_caller_identity" "current" {}

locals {
  name = "park-journal-${var.environment}"
}

resource "aws_s3_bucket" "photos" {
  bucket = "${local.name}-photos-${data.aws_caller_identity.current.account_id}"

  # These are copies. The originals are in the family's own photo library, and
  # npm run photos:send puts the copies back.
  force_destroy = true
}

resource "aws_s3_bucket_public_access_block" "photos" {
  bucket                  = aws_s3_bucket.photos.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "photos" {
  bucket = aws_s3_bucket.photos.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

data "aws_iam_policy_document" "photos" {
  statement {
    sid       = "OnlyThisWebsiteReads"
    effect    = "Allow"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.photos.arn}/photos/*"]

    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [var.distribution_arn]
    }
  }

  statement {
    sid       = "NeverWithoutEncryption"
    effect    = "Deny"
    actions   = ["s3:*"]
    resources = [aws_s3_bucket.photos.arn, "${aws_s3_bucket.photos.arn}/*"]

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }
}

resource "aws_s3_bucket_policy" "photos" {
  bucket     = aws_s3_bucket.photos.id
  policy     = data.aws_iam_policy_document.photos.json
  depends_on = [aws_s3_bucket_public_access_block.photos]
}

# ------------------------------------------------------------------ key --

# CloudFront gets the public half. The private half is also in Terraform's
# state, which is one more reason to keep that private. To change it:
# terraform apply -replace=module.family_photos.tls_private_key.pass
resource "tls_private_key" "pass" {
  algorithm = "RSA"
  rsa_bits  = 2048
}

resource "aws_cloudfront_public_key" "pass" {
  name_prefix = "${local.name}-photos-"
  comment     = "Checks the passes to the family's photos."
  encoded_key = tls_private_key.pass.public_key_pem

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_cloudfront_key_group" "pass" {
  name  = "${local.name}-photos"
  items = [aws_cloudfront_public_key.pass.id]
}

resource "aws_ssm_parameter" "pass" {
  name        = "/park-journal/${var.environment}/photo-pass-key"
  description = "Signs the passes to the family's photos."
  type        = "SecureString"
  value       = tls_private_key.pass.private_key_pem
}

# What the website's server may do here: sign a pass, and delete a photo that
# someone leaves out. It cannot open a picture or add one.
data "aws_iam_policy_document" "server" {
  statement {
    sid       = "SignPasses"
    effect    = "Allow"
    actions   = ["ssm:GetParameter"]
    resources = [aws_ssm_parameter.pass.arn]
  }

  statement {
    sid       = "DeleteWhatIsLeftOut"
    effect    = "Allow"
    actions   = ["s3:DeleteObject"]
    resources = ["${aws_s3_bucket.photos.arn}/photos/*"]
  }
}

resource "aws_iam_role_policy" "server" {
  name   = "photos"
  role   = var.server_role
  policy = data.aws_iam_policy_document.server.json
}
