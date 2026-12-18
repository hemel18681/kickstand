variable "name" {
  description = "Prefix for every resource name."
  type        = string
  default     = "kickstand"
}

variable "region" {
  description = "AWS region."
  type        = string
  default     = "us-east-1"
}

variable "vpc_cidr" {
  description = "Address range for the VPC."
  type        = string
  default     = "10.20.0.0/16"
}

variable "api_image" {
  description = "API image, for example <account>.dkr.ecr.<region>.amazonaws.com/kickstand-api:<git sha>."
  type        = string
}

variable "web_image" {
  description = "Web image. The ALB sends /api/* straight to the API, so the web image's API_ORIGIN is not used here."
  type        = string
}

variable "app_url" {
  description = "Public address of the app, for example https://app.example.com. Used in email links and the CSRF check."
  type        = string
}

variable "certificate_arn" {
  description = "ACM certificate for the app's domain. Leave empty to serve plain HTTP (testing only)."
  type        = string
  default     = ""
}

variable "admin_emails" {
  description = "Comma-separated emails that get the admin panel."
  type        = string
  default     = ""
}

variable "api_desired_count" {
  description = "Number of API tasks."
  type        = number
  default     = 1
}

variable "web_desired_count" {
  description = "Number of web tasks."
  type        = number
  default     = 1
}

variable "db_instance_class" {
  description = "RDS size. db.t4g.micro is in the 12-month free tier for new accounts."
  type        = string
  default     = "db.t4g.micro"
}
