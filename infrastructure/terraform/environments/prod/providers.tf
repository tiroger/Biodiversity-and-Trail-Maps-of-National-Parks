provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Application = "park-journal"
      Environment = "prod"
      ManagedBy   = "terraform"
    }
  }
}
