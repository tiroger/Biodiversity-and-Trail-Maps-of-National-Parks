variable "environment" {
  description = "Environment name, used in every resource name."
  type        = string
}

variable "sender_email" {
  description = "Address the sign-in codes come from. Amazon SES sends it a confirmation link."
  type        = string
}

variable "families" {
  description = <<-EOT
    Adults who can sign in, listed by family. The family's name is an ID for
    storage, so use something like "home" and not a surname. Changing the name
    later leaves the family's records behind under the old one.
  EOT
  type        = map(set(string))

  validation {
    condition     = alltrue([for id in keys(var.families) : can(regex("^[a-z0-9-]{1,40}$", id))])
    error_message = "A family's name can use small letters, numbers and dashes, up to 40."
  }

  validation {
    condition     = length(flatten([for emails in var.families : tolist(emails)])) == length(toset(flatten([for emails in var.families : [for email in emails : lower(email)]])))
    error_message = "An address can belong to one family only."
  }
}

variable "confirm_adult_addresses" {
  description = <<-EOT
    While Amazon SES is in its sandbox it only sends to confirmed addresses, so
    every adult gets a confirmation link. Set to false once AWS has given the
    account production access.
  EOT
  type        = bool
  default     = true
}
