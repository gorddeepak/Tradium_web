"""Record quote activation time for generated exits."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import TIMESTAMP

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("orders", sa.Column("active_after", TIMESTAMP(timezone=True, precision=3)))


def downgrade():
    op.drop_column("orders", "active_after")
