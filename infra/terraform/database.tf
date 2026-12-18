# Postgres 16 in private subnets. RDS creates the master password and keeps it in
# Secrets Manager, so it never appears in Terraform state or variables.

resource "aws_db_subnet_group" "main" {
  name       = var.name
  subnet_ids = aws_subnet.private[*].id
}

resource "aws_db_instance" "main" {
  identifier                  = var.name
  engine                      = "postgres"
  engine_version              = "16"
  instance_class              = var.db_instance_class
  allocated_storage           = 20
  storage_encrypted           = true
  db_name                     = "kickstand"
  username                    = "kickstand"
  manage_master_user_password = true
  db_subnet_group_name        = aws_db_subnet_group.main.name
  vpc_security_group_ids      = [aws_security_group.db.id]
  publicly_accessible         = false
  backup_retention_period     = 7
  deletion_protection         = true
  skip_final_snapshot         = false
  final_snapshot_identifier   = "${var.name}-final"
}

# The API reads DATABASE_URL, so keep a full connection string in its own secret.
# Fill its value once after the first apply (the password is in the RDS-managed secret):
#   aws secretsmanager put-secret-value --secret-id <name>/database-url \
#     --secret-string 'postgres://kickstand:<password>@<endpoint>:5432/kickstand?sslmode=require'
resource "aws_secretsmanager_secret" "database_url" {
  name = "${var.name}/database-url"
}

# Stripe keys go in one JSON secret: {"secret_key": "...", "webhook_secret": "..."}.
resource "aws_secretsmanager_secret" "stripe" {
  name = "${var.name}/stripe"
}
