variable "environment" {
  description = "Environment name, used in every resource name."
  type        = string
}

variable "repository" {
  description = "The GitHub repository that may publish, as owner/name."
  type        = string

  validation {
    condition     = can(regex("^[\\w.-]+/[\\w.-]+$", var.repository))
    error_message = "Name one repository, without wildcards."
  }
}

variable "repository_id" {
  description = "Its number: gh api repos/OWNER/NAME --jq .id"
  type        = string

  validation {
    condition     = can(regex("^\\d+$", var.repository_id))
    error_message = "This is a number."
  }
}

variable "branch" {
  description = "The only branch that is published."
  type        = string
  default     = "master"
}

variable "github_environment" {
  description = "The GitHub environment the publish job runs in."
  type        = string
  default     = "live"
}

variable "work_bucket_arn" {
  description = "Where the code is handed over."
  type        = string
}

variable "build_project_arn" {
  description = "The CodeBuild project that builds the pages."
  type        = string
}

variable "server_function_arn" {
  description = "The sign-in and journal function."
  type        = string
}

variable "notices_function_arn" {
  description = "The hourly check."
  type        = string
}
