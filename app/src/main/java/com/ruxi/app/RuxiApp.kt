package com.ruxi.app

import android.app.Application
import android.content.Context
import com.ruxi.app.agent.AgentRepository
import com.ruxi.app.agent.AgentSettingsStore
import com.ruxi.app.agent.ContextManager
import com.ruxi.app.data.ChatRepository
import com.ruxi.app.data.PresetRoles
import com.ruxi.app.data.imports.ImportRepository
import com.ruxi.app.data.ProfileStore
import com.ruxi.app.data.RoleRepository
import com.ruxi.app.data.cloud.CloudAuthRepository
import com.ruxi.app.data.cloud.CloudConfigStore
import com.ruxi.app.data.cloud.SyncRepository
import com.ruxi.app.sync.SyncWorker
import com.ruxi.core.database.RuxiDatabase
import com.ruxi.core.network.LlmGateway
import com.ruxi.core.network.NetworkModule
import com.ruxi.core.network.endpoint.EndpointRepository
import com.ruxi.core.network.openai.OpenAiCompatibleClient
import com.ruxi.core.network.security.SecretStore
import okhttp3.OkHttpClient
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.util.concurrent.TimeUnit

class RuxiApp : Application() {

    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
        SyncWorker.schedule(this)
    }
}

class AppContainer(context: Context) {

    private val appContext = context.applicationContext

    val json = NetworkModule.json

    val secretStore = SecretStore(appContext)

    val endpointRepository = EndpointRepository(appContext, json)

    val gateway: LlmGateway = OpenAiCompatibleClient(
        client = NetworkModule.createHttpClient(),
        json = json,
        secretStore = secretStore
    )

    val database: RuxiDatabase = RuxiDatabase.build(appContext)

    val roleRepository = RoleRepository(database.roleCardDao())

    val chatRepository = ChatRepository(database)

    val profileStore = ProfileStore(appContext)

    val cloudConfigStore = CloudConfigStore(appContext)

    val cloudAuthRepository = CloudAuthRepository(
        client = OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(25, TimeUnit.SECONDS)
            .build(),
        json = json,
        secretStore = secretStore,
        configStore = cloudConfigStore
    )

    val syncRepository = SyncRepository(chatRepository, cloudAuthRepository, json)

    val agentSettingsStore = AgentSettingsStore(appContext)

    val agentRepository = AgentRepository(
        db = database,
        gateway = gateway,
        endpointRepository = endpointRepository,
        secretStore = secretStore,
        cloudAuth = cloudAuthRepository
    )

    val contextManager = ContextManager(database, agentRepository)

    val importRepository = ImportRepository(database)

    init {
        CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
            if (roleRepository.count() == 0) {
                PresetRoles.all.forEach { roleRepository.seed(it) }
            }
        }
    }
}
