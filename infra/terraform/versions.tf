# AWS deployment draft for Kickstand: ECS Fargate behind an ALB, RDS Postgres, SQS.
# Not applied by this project. Applying it creates resources that AWS charges for
# (the ALB, Fargate tasks and RDS beyond the free tier), so read README.md first.

terraform {
  required_version = ">= 1.6"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.80"
    }
  }
  # Add a remote state backend (S3 with locking) before more than one person applies this.
}

provider "aws" {
  region = var.region
  default_tags {
    tags = { Project = var.name, ManagedBy = "terraform" }
  }
}
