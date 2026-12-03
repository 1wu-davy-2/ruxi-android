package com.ruxi.app

import android.app.Application
import android.content.Context
import com.ruxi.core.network.LlmGateway
import com.ruxi.core.network.NetworkModule
import com.ruxi.core.network.endpoint.EndpointRepository
import com.ruxi.core.network.openai.OpenAiCompatibleClient
import com.ruxi.core.network.security.SecretStore

class RuxiApp : Application() {

    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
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
}
