# The website. Every page is a file made ahead of time, kept in a private
# bucket and served by CloudFront. Only /api reaches code: one Lambda function
# with the family sign-in and journal.

data "aws_caller_identity" "current" {}

locals {
  name = "park-journal-${var.environment}"

  # Where a page may load things from. A new source of pictures or maps has to
  # be added here, or browsers will refuse it on the live site.
  content_security_policy = join("; ", [
    "default-src 'self'",
    # Next.js puts its page data in inline scripts.
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://www.nps.gov https://*.wikimedia.org https://*.mapbox.com https://cdn.recreation.gov",
    "connect-src 'self' https://*.mapbox.com",
    "worker-src blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ])
}

# ---------------------------------------------------------------- pages --

resource "aws_s3_bucket" "pages" {
  bucket = "${local.name}-pages-${data.aws_caller_identity.current.account_id}"

  # Everything in it can be built again.
  force_destroy = true
}

resource "aws_s3_bucket_public_access_block" "pages" {
  bucket                  = aws_s3_bucket.pages.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

data "aws_iam_policy_document" "pages" {
  statement {
    sid       = "OnlyThisWebsiteReads"
    effect    = "Allow"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.pages.arn}/*"]

    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.site.arn]
    }
  }

  # Without this a missing page is "forbidden" and not "not found".
  statement {
    sid       = "TellMissingFromForbidden"
    effect    = "Allow"
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.pages.arn]

    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.site.arn]
    }
  }
}

resource "aws_s3_bucket_policy" "pages" {
  bucket     = aws_s3_bucket.pages.id
  policy     = data.aws_iam_policy_document.pages.json
  depends_on = [aws_s3_bucket_public_access_block.pages]
}

# --------------------------------------------------------------- server --

data "archive_file" "server" {
  type        = "zip"
  source_file = var.server_file
  output_path = "${path.root}/.terraform/server.zip"
}

data "aws_iam_policy_document" "lambda" {
  statement {
    effect  = "Allow"
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "server" {
  name               = "${local.name}-server"
  description        = "The family sign-in and journal."
  assume_role_policy = data.aws_iam_policy_document.lambda.json
}

resource "aws_iam_role_policy_attachment" "journal" {
  role       = aws_iam_role.server.name
  policy_arn = var.journal_policy_arn
}

# Its log group already exists, so it may write to that one and make no others.
data "aws_iam_policy_document" "logs" {
  statement {
    effect    = "Allow"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.server.arn}:*"]
  }
}

resource "aws_iam_role_policy" "logs" {
  name   = "logs"
  role   = aws_iam_role.server.id
  policy = data.aws_iam_policy_document.logs.json
}

resource "aws_cloudwatch_log_group" "server" {
  name              = "/aws/lambda/${local.name}-server"
  retention_in_days = 14
}

resource "aws_lambda_function" "server" {
  function_name    = "${local.name}-server"
  description      = "The family sign-in and journal."
  role             = aws_iam_role.server.arn
  runtime          = "nodejs24.x"
  architectures    = ["arm64"]
  handler          = "server.handler"
  filename         = data.archive_file.server.output_path
  source_code_hash = data.archive_file.server.output_base64sha256
  memory_size      = 512
  # The camp helper may take 25 seconds, and API Gateway gives up after 30.
  timeout = 29

  environment {
    variables = var.server_settings
  }

  # Terraform only puts the first version there. release.ts replaces it.
  lifecycle {
    ignore_changes = [filename, source_code_hash]
  }

  depends_on = [aws_cloudwatch_log_group.server, aws_iam_role_policy.logs]
}

resource "aws_apigatewayv2_api" "server" {
  name          = "${local.name}-server"
  protocol_type = "HTTP"
}

resource "aws_apigatewayv2_integration" "server" {
  api_id                 = aws_apigatewayv2_api.server.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.server.invoke_arn
  payload_format_version = "2.0"
}

resource "aws_apigatewayv2_route" "server" {
  api_id    = aws_apigatewayv2_api.server.id
  route_key = "ANY /api/{path+}"
  target    = "integrations/${aws_apigatewayv2_integration.server.id}"
}

resource "aws_apigatewayv2_stage" "server" {
  api_id      = aws_apigatewayv2_api.server.id
  name        = "$default"
  auto_deploy = true

  # Plenty for a family, and a ceiling on what a stranger's script can cost.
  default_route_settings {
    throttling_rate_limit  = 10
    throttling_burst_limit = 30
  }
}

resource "aws_lambda_permission" "api" {
  statement_id  = "OnlyThisApi"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.server.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.server.execution_arn}/*/*"
}

# ------------------------------------------------------------- delivery --

data "aws_cloudfront_cache_policy" "pages" {
  name = "Managed-CachingOptimized"
}

data "aws_cloudfront_cache_policy" "never" {
  name = "Managed-CachingDisabled"
}

data "aws_cloudfront_origin_request_policy" "server" {
  name = "Managed-AllViewerExceptHostHeader"
}

resource "aws_cloudfront_origin_access_control" "pages" {
  name                              = "${local.name}-pages"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

resource "aws_cloudfront_origin_access_control" "photos" {
  name                              = "${local.name}-photos"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

resource "aws_cloudfront_function" "page_address" {
  name    = "${local.name}-page-address"
  runtime = "cloudfront-js-2.0"
  comment = "Finds the file for a page."
  publish = true
  code    = file("${path.module}/page-address.js")
}

resource "aws_cloudfront_response_headers_policy" "site" {
  name = local.name

  security_headers_config {
    content_security_policy {
      content_security_policy = local.content_security_policy
      override                = true
    }

    content_type_options {
      override = true
    }

    referrer_policy {
      # Mapbox checks which site a map is on, so the site's address is sent, but never the page.
      referrer_policy = "strict-origin-when-cross-origin"
      override        = true
    }

    strict_transport_security {
      access_control_max_age_sec = 31536000
      override                   = true
    }
  }

  custom_headers_config {
    items {
      header   = "Permissions-Policy"
      value    = "camera=(), microphone=(), geolocation=(), payment=()"
      override = true
    }
  }
}

resource "aws_cloudfront_distribution" "site" {
  comment             = "Park Journal (${var.environment})"
  enabled             = true
  aliases             = [var.domain_name]
  is_ipv6_enabled     = true
  http_version        = "http2and3"
  price_class         = "PriceClass_100"
  wait_for_deployment = true

  origin {
    origin_id                = "pages"
    domain_name              = aws_s3_bucket.pages.bucket_regional_domain_name
    origin_access_control_id = aws_cloudfront_origin_access_control.pages.id
  }

  origin {
    origin_id   = "server"
    domain_name = trimprefix(aws_apigatewayv2_api.server.api_endpoint, "https://")

    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }
  }

  origin {
    origin_id                = "photos"
    domain_name              = var.photos.bucket_domain
    origin_access_control_id = aws_cloudfront_origin_access_control.photos.id
  }

  default_cache_behavior {
    target_origin_id           = "pages"
    viewer_protocol_policy     = "redirect-to-https"
    allowed_methods            = ["GET", "HEAD"]
    cached_methods             = ["GET", "HEAD"]
    compress                   = true
    cache_policy_id            = data.aws_cloudfront_cache_policy.pages.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.site.id

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.page_address.arn
    }
  }

  # A family's answers are never kept in the delivery network.
  ordered_cache_behavior {
    path_pattern               = "/api/*"
    target_origin_id           = "server"
    viewer_protocol_policy     = "https-only"
    allowed_methods            = ["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"]
    cached_methods             = ["GET", "HEAD"]
    cache_policy_id            = data.aws_cloudfront_cache_policy.never.id
    origin_request_policy_id   = data.aws_cloudfront_origin_request_policy.server.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.site.id
  }

  # Only with a pass that the server signed for a signed-in family. Nothing is
  # kept here, so a photo that is left out is gone at once.
  ordered_cache_behavior {
    path_pattern               = "/photos/*"
    target_origin_id           = "photos"
    viewer_protocol_policy     = "https-only"
    allowed_methods            = ["GET", "HEAD"]
    cached_methods             = ["GET", "HEAD"]
    trusted_key_groups         = [var.photos.key_group]
    cache_policy_id            = data.aws_cloudfront_cache_policy.never.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.site.id
  }

  custom_error_response {
    error_code            = 404
    response_code         = 404
    response_page_path    = "/404.html"
    error_caching_min_ttl = 60
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    acm_certificate_arn      = var.certificate_arn
    ssl_support_method       = "sni-only"
    minimum_protocol_version = "TLSv1.2_2021"
  }
}
