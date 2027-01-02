output "environment_variables" {
  description = "Settings the website's server needs. None of them is a secret."
  value = {
    LOOK_ENDPOINT = aws_sagemaker_endpoint.model.name
  }
}
