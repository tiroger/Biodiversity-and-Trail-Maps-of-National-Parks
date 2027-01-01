variable "aws_region" {
  description = "AWS region."
  type        = string
  default     = "us-east-1"
}

variable "domain_name" {
  description = "The website's address, without https://. The bootstrap folder makes its certificate."
  type        = string
  default     = "nationalparks.cyclingscientist.com"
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

# npm run deploy fills these in from .env. Terraform hands them to AWS and keeps
# no copy, in its state or in a plan.
variable "nps_api_key" {
  description = "Key for the National Park Service's data."
  type        = string
  sensitive   = true
  ephemeral   = true
}

variable "recreation_api_key" {
  description = "Key for Recreation.gov's list of campsites."
  type        = string
  sensitive   = true
  ephemeral   = true
}

variable "mapbox_token" {
  description = "Public Mapbox token that only works on the live site."
  type        = string
  sensitive   = true
  ephemeral   = true
}

variable "keys_version" {
  description = "Any number that changes when a key does, because Terraform cannot see the difference itself."
  type        = object({ nps_api_key = number, recreation_api_key = number, mapbox_token = number })
}
