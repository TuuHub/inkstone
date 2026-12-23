package all

import (
	"github.com/restic/restic/internal/backend/local"
	"github.com/restic/restic/internal/backend/location"
	"github.com/restic/restic/internal/backend/rclone"
)

// Backends: a folder, and rclone for everything that is further away.
func Backends() *location.Registry {
	backends := location.NewRegistry()
	backends.Register(local.NewFactory())
	backends.Register(rclone.NewFactory())
	return backends
}
