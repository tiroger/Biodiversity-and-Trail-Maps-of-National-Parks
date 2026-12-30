# Terraform

Follows the layout of windchaser-ai: shared modules, and one folder for each environment.

```text
modules/family-accounts/   Cognito sign-in, the DynamoDB journal, and SES for the codes
environments/dev/          Puts the modules together
```

**Nothing here has been applied yet.** These checks need no AWS account:

```bash
terraform fmt -recursive -check
cd modules/family-accounts && terraform init -backend=false && terraform test
cd environments/dev && terraform init -backend=false && terraform validate
```

Before the first apply:

1. Copy `terraform.tfvars.example` and `backend.hcl.example` without `.example`, and fill them in. Git ignores the copies. They, and the state, hold the adults' email addresses, so keep state in a private bucket.
2. After the apply, the sender and every adult get a link from Amazon SES. No code can be sent until they click it.
3. Give the website's server the `website_settings` output, and attach `journal_policy_arn` to its role.

To check at the first real sign-in, because AWS's documentation does not settle them: that an adult added without a password can sign in with an email code straight away, and that no managed login domain is needed.

To add or remove an adult, change `families` and apply. The pool and the table refuse to be deleted.
