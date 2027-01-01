variable "environment" {
  description = "Environment name, used in every resource name."
  type        = string
}

variable "domain_name" {
  description = "The address people open, without https://."
  type        = string
}

variable "certificate_arn" {
  description = "An issued certificate for that address, in us-east-1."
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

variable "photos" {
  description = "Where the family's photos are, and the keys that sign a pass to them."
  type        = object({ bucket_domain = string, key_group = string })
}
