# Runs with a pretend AWS: terraform test. Nothing is created.
mock_provider "aws" {
  mock_data "aws_iam_policy_document" {
    defaults = { json = "{\"Version\":\"2012-10-17\",\"Statement\":[]}" }
  }
  mock_data "aws_iam_openid_connect_provider" {
    defaults = { arn = "arn:aws:iam::111122223333:oidc-provider/token.actions.githubusercontent.com" }
  }
}

variables {
  environment          = "test"
  repository           = "someone/parks"
  repository_id        = "42"
  work_bucket_arn      = "arn:aws:s3:::work"
  build_project_arn    = "arn:aws:codebuild:us-east-1:111122223333:project/site"
  server_function_arn  = "arn:aws:lambda:us-east-1:111122223333:function:server"
  notices_function_arn = "arn:aws:lambda:us-east-1:111122223333:function:notices"
}

run "only_this_workflow" {
  assert {
    condition = { for rule in data.aws_iam_policy_document.assume.statement[0].condition : trimprefix(rule.variable, "token.actions.githubusercontent.com:") => "${rule.test} ${join(",", rule.values)}" } == {
      aud              = "StringEquals sts.amazonaws.com"
      sub              = "StringEquals repo:someone/parks:environment:live"
      repository_id    = "StringEquals 42"
      ref              = "StringEquals refs/heads/master"
      job_workflow_ref = "StringEquals someone/parks/.github/workflows/publish.yml@refs/heads/master"
    }
    error_message = "Only the publish workflow, on master, in this repository, may use the role."
  }
  assert {
    condition     = !anytrue([for text in flatten([for rule in data.aws_iam_policy_document.publish.statement : concat(tolist(rule.actions), tolist(rule.resources))]) : strcontains(text, "*")])
    error_message = "Every action and resource must be named."
  }
}

run "no_wildcard_repository" {
  command = plan
  variables { repository = "someone/*" }
  expect_failures = [var.repository]
}
