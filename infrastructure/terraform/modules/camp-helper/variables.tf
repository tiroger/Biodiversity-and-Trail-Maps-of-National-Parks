variable "model" {
  description = "The Claude model in Amazon Bedrock that answers."
  type        = string
  default     = "us.anthropic.claude-haiku-5-5"
}

variable "work_bucket" {
  description = "Where the nightly build leaves the campground facts."
  type        = object({ name = string, arn = string })
}

variable "server_role" {
  description = "Name of the role the website's server runs as."
  type        = string
}
