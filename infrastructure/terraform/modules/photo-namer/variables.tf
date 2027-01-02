variable "environment" {
  description = "Short name that goes into every resource name, such as prod."
  type        = string
}

variable "archive" {
  description = "The packed model on this computer, and its checksum from models/species/package.json."
  type        = object({ file = string, sha256 = string })

  validation {
    condition     = can(regex("^[0-9a-f]{64}$", var.archive.sha256))
    error_message = "The checksum has 64 characters, 0 to 9 and a to f."
  }
}

variable "container" {
  description = "Which of Hugging Face's containers runs it."
  type        = string
  default     = "2.6.0-transformers5.5.3-cpu-py312-ubuntu22.04"
}

variable "photos_at_once" {
  description = "How many photos can be looked at in the same moment."
  type        = number
  default     = 2
}

variable "server_role" {
  description = "Name of the role the website's server runs as."
  type        = string
}
