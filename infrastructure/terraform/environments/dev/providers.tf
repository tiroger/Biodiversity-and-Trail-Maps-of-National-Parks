provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Application = "park-journal"
      Environment = "dev"
      ManagedBy   = "terraform"
    }
  }
}
