variable "aws_region" {
  description = "AWS region."
  type        = string
  default     = "us-east-1"
}

variable "sender_email" {
  description = "Address the sign-in codes come from."
  type        = string
}

variable "families" {
  description = "Adults who can sign in, listed by family."
  type        = map(set(string))
}
