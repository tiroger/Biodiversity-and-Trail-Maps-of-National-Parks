# What has to exist before the website: the place Terraform keeps its state, and
# the certificate for the website's address. Applied once, by hand. Its own
# state stays on the computer that ran it.

terraform {
  required_version = ">= 1.11.0, < 2.0.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}

provider "aws" {
  region = "us-east-1"

  default_tags {
    tags = {
      Application = "park-journal"
      Environment = "shared"
      ManagedBy   = "terraform"
    }
  }
}

variable "domain_name" {
  description = "The website's address, without https://. The same one is in environments/prod/variables.tf."
  type        = string
  default     = "nationalparks.cyclingscientist.com"
}

data "aws_caller_identity" "current" {}

resource "aws_s3_bucket" "state" {
  bucket = "park-journal-tfstate-${data.aws_caller_identity.current.account_id}"

  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_s3_bucket_versioning" "state" {
  bucket = aws_s3_bucket.state.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_public_access_block" "state" {
  bucket                  = aws_s3_bucket.state.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_lifecycle_configuration" "state" {
  bucket     = aws_s3_bucket.state.id
  depends_on = [aws_s3_bucket_versioning.state]

  rule {
    id     = "expire-old-state"
    status = "Enabled"

    filter {}

    noncurrent_version_expiration {
      noncurrent_days = 90
    }
  }
}

# AWS issues it once the record below is in the domain's DNS, which is at Wix.
# The record has to stay there, because AWS looks for it again at every renewal.
resource "aws_acm_certificate" "site" {
  domain_name       = var.domain_name
  validation_method = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

output "certificate_record" {
  description = "Add this to the domain's DNS."
  value       = [for record in aws_acm_certificate.site.domain_validation_options : { type = record.resource_record_type, name = record.resource_record_name, value = record.resource_record_value }]
}

output "state_bucket" {
  description = "Goes in environments/prod/backend.hcl."
  value       = aws_s3_bucket.state.id
}
