variable "environment" {
  description = "Environment name, used in every resource name."
  type        = string
}

variable "distribution_arn" {
  description = "The CloudFront distribution that shows the photos."
  type        = string
}

variable "server_role" {
  description = "Name of the role the website's server runs as."
  type        = string
}
