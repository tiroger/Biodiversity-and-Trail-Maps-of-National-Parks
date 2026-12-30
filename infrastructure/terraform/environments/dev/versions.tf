terraform {
  required_version = ">= 1.11.0, < 2.0.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.100"
    }
  }

  # The bucket, key and region come from backend.hcl. State holds the adults'
  # email addresses, so it must never be kept in this public repository.
  backend "s3" {}
}
