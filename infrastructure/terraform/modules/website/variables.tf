variable "environment" {
  description = "Environment name, used in every resource name."
  type        = string
}

variable "server_file" {
  description = "The family's server as one file, made by npm run build:functions."
  type        = string
}

variable "server_settings" {
  description = "Environment variables for the family's server. Never a secret."
  type        = map(string)
}

variable "journal_policy_arn" {
  description = "Lets the family's server read and write journals."
  type        = string
}
