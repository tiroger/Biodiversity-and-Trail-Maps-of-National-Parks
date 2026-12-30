module "family_accounts" {
  source = "../../modules/family-accounts"

  environment  = "dev"
  sender_email = var.sender_email
  families     = var.families
}
