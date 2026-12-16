package ai.nodemode.formchem

import android.app.Application

class FormchemApp : Application() {
    val engine: Engine by lazy { Engine(this) }
}
