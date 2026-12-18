# AWS deployment draft

This Terraform describes how Kickstand runs on AWS once it outgrows the free tiers. It passes `terraform fmt -check` and `terraform validate`. It has not been applied.

**Cost:** applying it creates resources that AWS bills by the hour: the load balancer, the Fargate tasks and the database (a `db.t4g.micro` is in the 12-month free tier for new accounts; the others are not). Price it in the AWS pricing calculator for your region before applying, and run `terraform destroy` when you're done practising. For free AWS practice, use the LocalStack profile in `docker-compose.yml`.

## What it creates

- A VPC with two public subnets (load balancer and tasks) and two private subnets (database). Tasks get public IPs instead of a NAT gateway, which saves its monthly fee; their security group only accepts traffic from the load balancer.
- ECR repositories for the API and web images, keeping the last 20 images.
- An ECS cluster with one API and one web service on Fargate, with rollback on failed deployments and logs in CloudWatch.
- An Application Load Balancer: `/api/*` goes to the API, everything else to the web app, so the browser sees one origin. With `certificate_arn` set, HTTP redirects to HTTPS.
- RDS Postgres 16, encrypted, private, with its password created and kept by RDS in Secrets Manager.
- Secrets for `DATABASE_URL` and the Stripe keys, read by ECS at start-up.
- An SQS queue with a dead-letter queue, ready for moving email off the request path.

## Apply it

```bash
cd infra/terraform
terraform init
terraform apply -var api_image=... -var web_image=... -var app_url=https://app.example.com -var certificate_arn=arn:aws:acm:...
```

Then fill the two secrets (the outputs show where), push the images to the ECR repositories in `ecr_repositories`, point your domain at `alb_dns_name`, and add `stripe_webhook_url` in the Stripe dashboard. The first apply needs the images to exist, so push them to ECR first or start with the services' `desired_count` at 0.

Before a team uses it, add a remote state backend (S3 with locking) in `versions.tf`.
