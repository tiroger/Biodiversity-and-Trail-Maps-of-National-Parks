output "environment_variables" {
  description = "Settings the website's server needs. None of them is a secret."
  value = {
    HELPER_MODEL        = var.model
    HELPER_FACTS_BUCKET = var.work_bucket.name
  }
}
