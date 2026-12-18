# A queue for outgoing email, with a dead-letter queue for messages that keep failing.
# The starter sends email inline today (see the outbox_emails table); this is where a
# worker would read from once email moves off the request path (milestone M7).

resource "aws_sqs_queue" "email_dlq" {
  name                      = "${var.name}-email-dlq"
  message_retention_seconds = 1209600
}

resource "aws_sqs_queue" "email" {
  name                       = "${var.name}-email"
  visibility_timeout_seconds = 60
  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.email_dlq.arn
    maxReceiveCount     = 5
  })
}
