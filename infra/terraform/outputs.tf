output "alb_dns_name" {
  description = "Point the app's domain here (CNAME or Route 53 alias)."
  value       = aws_lb.main.dns_name
}

output "ecr_repositories" {
  description = "Push images here."
  value       = { for k, r in aws_ecr_repository.app : k => r.repository_url }
}

output "database_endpoint" {
  description = "Use in the database-url secret."
  value       = aws_db_instance.main.address
}

output "database_master_secret_arn" {
  description = "Secret that RDS manages, holding the master password."
  value       = aws_db_instance.main.master_user_secret[0].secret_arn
}

output "stripe_webhook_url" {
  description = "Add this endpoint in the Stripe dashboard."
  value       = "${var.app_url}/api/billing/webhook"
}

output "email_queue_url" {
  value = aws_sqs_queue.email.url
}
