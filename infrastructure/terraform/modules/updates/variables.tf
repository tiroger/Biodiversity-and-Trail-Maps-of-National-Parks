variable "environment" {
  description = "Environment name, used in every resource name."
  type        = string
}

variable "notices_file" {
  description = "The hourly notices check as one file, made by npm run build:functions."
  type        = string
}

variable "park_codes" {
  description = "NPS codes of the parks on the site."
  type        = set(string)
}

variable "alert_email" {
  description = "Who hears about an update that failed. AWS sends a confirmation link first."
  type        = string
}

variable "pages_bucket" {
  description = "Where the pages are kept."
  type        = object({ name = string, arn = string })
}

variable "distribution" {
  description = "The CloudFront distribution that serves them."
  type        = object({ id = string, arn = string })
}
