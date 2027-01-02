# Park Journal on AWS

Online since December 31, 2026.

```text
bootstrap/                 The private bucket for Terraform's state, and the certificate. Applied once, by hand
modules/family-accounts/   Cognito sign-in, the DynamoDB journal, and SES for the codes
modules/family-photos/     A private S3 bucket for the album, and the key for passes to it
modules/website/           S3 and CloudFront for the pages, Lambda and API Gateway for /api
modules/camp-helper/       Lets the server ask Claude Sonnet 5.6 in Amazon Bedrock about the parks
modules/photo-namer/       BioCLIP 2.5 from Hugging Face on SageMaker, which names what is in a photo
modules/updates/           Hourly notices, the nightly build, and an email when one fails
modules/publishing/        Lets GitHub publish the site after a merge, and nothing else
environments/prod/         Puts the modules together, with a spending alert
```

```text
visitor -> CloudFront -> S3                       every page, picture list and notice
                      -> API Gateway -> Lambda    /api only: sign-in, the journal and the park helper
                                        -> Cognito, DynamoDB, Claude in Bedrock, BioCLIP on SageMaker
                      -> S3                       /photos only, with a pass that Lambda signed
every hour   Lambda    -> NPS -> S3               closures and dangers
every night  CodeBuild -> NPS -> build -> S3      everything else
                       -> Recreation.gov          campsites, once a week
```

## The address

The site is at `nationalparks.cyclingscientist.com`. That domain's DNS is at Wix, not in AWS, so its two CNAME records are added there by hand: one proves to AWS that the address is ours, and one points to CloudFront. The address is in `bootstrap/main.tf` and `environments/prod/variables.tf`.

## Why not Amplify, like windchaser-ai

Checked on 2026-12-30: the Amplify Hosting that Terraform can manage supports Next.js up to version 15, and this site uses 16. AWS's newer Amplify supports 16, and its documentation shows no way to manage it with Terraform. This site also needs a server only for `/api`, so its pages can be files. Browsing never starts any code.

## Checks that need no AWS account

```bash
terraform fmt -recursive -check
(cd modules/website && terraform init -backend=false && terraform test)     # the same in the others
(cd environments/prod && terraform init -backend=false && terraform validate)
```

## The family's photos

A signed-in device gets a pass from the server: three cookies that open one family's folder for 12 hours. CloudFront checks them on every picture, so the bucket stays private and the server never handles a picture. Signing out takes the pass back. A pass from a lost phone stops working by itself.

```bash
npm run photos              # finds new park photos on the Mac
npm run photos:send         # says how many and how large, and sends them after a yes
```

- The bucket holds copies without place, date or camera details. The list, with each photo's park and time, is in the journal's table.
- The server may delete a photo that someone leaves out. It cannot open one or add one.
- A photo that is left out on the live site stays in the home site's album, because those are separate copies. It is never sent again.

## The park helper

Only a signed-in device can ask, and each family 10 times a day. The server may call one model and no other, in the United States. It reads the park facts from one file that the nightly build leaves in the work bucket.

- Using Claude for the first time accepts Anthropic's terms for the whole AWS account. A person has to do that, signed in with more rights than the server has: `AWS_PROFILE=... npm run helper:check -w web`. It asks twenty real questions, checks the answers, prints what they cost, and stops at $1.
- At home the helper is off. `HELPER_MODEL=us.anthropic.claude-sonnet-5-6` in the environment switches it on, and it then uses the AWS account this computer is signed in to.
- To remove it, take out `module "camp_helper"` and its `environment_variables`, and run `npm run deploy`. The field disappears with it.

## The photo namer

Only a signed-in device can show it a photo, and each family 60 times a day. The browser makes a small copy without place, date or camera details, and sends it with the park's four letters. Neither the server nor the model keeps it or writes it to a log.

- The package has to be on the computer that runs `npm run deploy` when it is new: `models/species/README.md` says how to make it. Terraform sends it, over 1 GB, to a private bucket of its own.
- It sleeps while nobody asks. The first photo after a while waits for it to wake, and the site says so. Tapping the camera already wakes it.
- It needs 6 GB of memory, the most AWS gives a serverless endpoint. Some accounts start with 3 GB: see "Memory size in MB per serverless endpoint" under SageMaker in Service Quotas.
- To remove it, take out `module "photo_namer"` and its `environment_variables`, and run `npm run deploy`. The camera disappears with it.

## The first time

Sign in to AWS and choose the account with `AWS_PROFILE` first. `aws sts get-caller-identity` shows which one it is.

1. `cd bootstrap && terraform init && terraform apply`. Keep the `terraform.tfstate` it leaves there. Git ignores it. It prints a DNS record: add it to the domain and leave it there. AWS then issues the certificate, usually within the hour, and the next steps need it.
2. In `environments/prod`, copy `terraform.tfvars.example` and `backend.hcl.example` without `.example`, and fill them in. Git ignores the copies. They, and the state, hold the adults' email addresses.
3. `npm run deploy` from the root of the repository. Terraform shows what it will make and waits for a yes. Then the command stops, because the live site needs its own Mapbox token, limited to the site's address. Put that in `.env` as `MAPBOX_TOKEN_LIVE`.
4. Terraform stops at the Cognito user pool the first time, because AWS has not confirmed the sender yet. Click the links AWS emails: one from SES for the sender and for each adult, and one for alerts.
5. `npm run deploy` again. It ends by naming the DNS record that sends the site's address to CloudFront. Add it, and run the command once more to check the site.
6. In Billing, under Cost allocation tags, make sure `Application` is active. The spending alert counts by that tag, and AWS can take a day to offer it.

7. For publishing from GitHub, make an environment there called `live` that only takes `master`, and give it the role's name as a secret: `terraform output -raw github_role | gh secret set AWS_ROLE_ARN --env live`.

Nothing has to be run to keep the facts up to date.

## Changes

- **To the site:** open a pull request. GitHub tests it, and merging it to `master` tests it again and puts it online. When something fails, the last good version stays.
- **To the AWS setup or its keys:** `npm run deploy -- --plan` shows what would change, and `npm run deploy` does it, from a computer. This repository is public, so its action logs are too, and Terraform's output shows the adults' email addresses. Terraform also needs far more access than publishing does.

## Taking it all down, and building it again

Everything on AWS is made by Terraform. Outside it are only the two DNS records at Wix, the links in AWS's confirmation emails, the cost tag, and GitHub's `live` environment.

1. **Save the journal.** On the live site's badges page, choose "Keep a copy" for each family. Nothing else is lost for good: the photos are copies, and accounts are made again from `terraform.tfvars`.
2. The user pool and the journal table refuse to be deleted. In `modules/family-accounts/main.tf`, set `deletion_protection` to `"INACTIVE"`, `deletion_protection_enabled` to `false` and both `prevent_destroy` to `false`, and run `npm run deploy`.
3. In `environments/prod`, run `terraform destroy`. It asks for the two keys: anything will do. Leave `bootstrap/` alone, so the state and the certificate stay.
4. To build it again, undo step 2 and run `npm run deploy`. CloudFront gets a new address, so change that CNAME record. Give GitHub the new role as in step 7 above, load the copy of the journal, and run `npm run photos:send`.

## What keeps publishing safe

- GitHub holds no AWS key. AWS gives a short visit only to `publish.yml`, on `master`, in the repository with this number, in the `live` environment. `modules/publishing` has the rules.
- Pull requests from strangers wait for approval, and their tests can reach no secret and no part of AWS.
- The job with access to AWS installs no packages, and packages may not run programs while they are installed anywhere.
- Every action is pinned to one exact version, and GitHub refuses any that is not. Updating one means changing its long number on purpose.
- `master` takes only pull requests that passed the tests, and its history cannot be rewritten.
- What is merged runs as the site, so it can reach the journal. The GitHub account that can merge needs two-step sign-in.

## Still to check

AWS's documentation does not settle these, and nobody has signed in to the live site yet:

- An adult added without a password can sign in with an email code straight away, and no managed login domain is needed.
- Codes arrive. If the sender's domain has a strict DMARC policy, mail sent through SES can be refused until the domain itself is verified in SES.

## Cost

For one family this should be under $1 a month: CloudFront's free 1 TB a month, 10,000 free Cognito users, 100 free CodeBuild minutes a month, and a few cents for storage and requests. An email goes out at half of `monthly_budget_usd`, which is $5. API Gateway takes at most 10 requests a second, which limits what a stranger's script can cost.

The park helper is paid for by the question. The spending email does not count it, because Bedrock's calls carry no tag. The daily number is its limit.

The photo namer costs $0.00012 for each second it works, so a photo is far below a cent, and a minute of waking up is under one cent. Its package takes 1 GB, about 2 cents a month.

A thousand photos take about 1.4 GB, which is a few cents a month.
