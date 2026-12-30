variable "aws_region" {
  description = "AWS region."
  type        = string
  default     = "us-east-1"
}

variable "sender_email" {
  description = "Address the sign-in codes come from, and where alerts about spending and failed updates go."
  type        = string
}

variable "families" {
  description = "Adults who can sign in, listed by family."
  type        = map(set(string))
}

variable "monthly_budget_usd" {
  description = "Monthly spending that is worth an email."
  type        = number
  default     = 5
}
