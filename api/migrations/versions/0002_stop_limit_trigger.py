"""Persist the trigger time of an activated stop-limit order."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import TIMESTAMP


revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("orders", sa.Column("triggered_at", TIMESTAMP(timezone=True, precision=3)))


def downgrade():
    op.drop_column("orders", "triggered_at")
